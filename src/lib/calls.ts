/**
 * frontend/src/lib/calls.ts
 *
 * Phase 2B Calls workspace contracts and vocabulary. The backend mirror lives
 * in backend/calls/constants.py and backend/calls/schemas.py — update together.
 */

export type CallDirection = 'inbound' | 'outbound';
export type CallContactType = 'agent' | 'buyer' | 'lead';
export type CallHistoryTab = 'all' | 'missed' | 'unknown';
export type CallbackTab =
  | 'needs_callback'
  | 'scheduled'
  | 'overdue'
  | 'resolved'
  | 'dismissed'
  | 'restricted'
  | 'legacy_review';
export type CallViewTab = CallHistoryTab | 'needs_callback';
export type CallbackState =
  | 'needs_callback'
  | 'scheduled'
  | 'resolved'
  | 'dismissed';

export type CallResponsibility =
  | 'all'
  | 'my_calls'
  | 'my_relationships'
  | 'assigned_to_me'
  | 'unassigned'
  | 'team'
  | 'employee';

export interface CallItem {
  id: string;
  direction: CallDirection;
  created_at: string;
  duration: number;
  contact_type: CallContactType | null;
  contact_type_label: string;
  contact_id: string | null;
  contact_name: string;
  contact_phone: string | null;
  contact_phone_key: string | null;
  is_unknown: boolean;
  relationship_status: string | null;
  relationship_owner_id: string | null;
  relationship_owner_name: string | null;
  employee_id: string | null;
  employee_name: string | null;
  initiated_by_operator_id: string | null;
  answered_by_operator_id: string | null;
  business_outcome: string | null;
  business_outcome_label: string | null;
  business_outcome_source?: string | null;
  outcome_state?: 'not_required' | 'required' | 'recorded';
  outcome_recorded_at?: string | null;
  outcome_recorded_by_operator_id?: string | null;
  outcome_recorded_by_name?: string | null;
  call_context?: 'direct' | 'queue' | 'adhoc' | 'callback' | 'inbound';
  can_record_outcome?: boolean;
  can_correct_outcome?: boolean;
  result_code: string;
  result_label: string;
  legacy_disposition: string | null;
  provider_status: string | null;
  inbound_handling?: string | null;
  forward_reviewed_at?: string | null;
  forward_reviewed_by_operator_id?: string | null;
  runtime_routing_stage?: string | null;
  recording_duration?: number;
  meaningful_interaction: boolean;
  recording_available: boolean;
  recording_authorized: boolean;
  recording_sid: string | null;
  contact_context_restricted: boolean;
  open_obligation_id: string | null;
  open_obligation_state: string | null;
  is_missed: boolean;
}

export interface CallListResponse {
  items: CallItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
  outcome_required_count?: number;
}

export interface CallCandidate {
  entity_type: CallContactType;
  entity_id: string;
  context_key: string;
  name: string | null;
  phone: string | null;
  match_sources: string[];
  relationship_status: string | null;
  owner_operator_id: string | null;
  do_not_contact: boolean;
}

export interface CallContactContext {
  contact_type: CallContactType | null;
  contact_id: string | null;
  name: string;
  phone: string | null;
  phone_key: string | null;
  relationship_status: string | null;
  relationship_owner_id: string | null;
  relationship_owner_name: string | null;
  is_unknown: boolean;
  restricted: boolean;
  resolution: string;
  shared_line: boolean;
  candidates: CallCandidate[];
}

export interface CallObligationSummary {
  id: string;
  kind: 'callback' | 'message_response';
  state: string;
  origin: string;
  phone_key: string;
  context_key: string;
  contact_type: CallContactType | null;
  contact_id: string | null;
  source_count: number;
  first_source_at: string | null;
  last_source_at: string | null;
  first_required_attention_at: string;
  last_activity_at: string | null;
  attempt_count: number;
  last_attempt_at: string | null;
  assigned_operator_id: string | null;
  assigned_operator_name: string | null;
  assignment_source: string | null;
  scheduled_event_id: string | null;
  scheduled_for: string | null;
  is_overdue: boolean;
  resolved_at: string | null;
  resolved_by_operator_id: string | null;
  resolution_reason: string | null;
  dismissed_at: string | null;
  dismissal_reason: string | null;
  dismissal_notes: string | null;
  legacy_source_list_id: string | null;
}

export interface CallNoteItem {
  id: string;
  body: string;
  author_operator_id: string | null;
  author_name: string | null;
  created_at: string;
}

export interface RecentMessageItem {
  id: string;
  conversation_id: string;
  direction: CallDirection;
  body: string | null;
  created_at: string;
}

export interface CallLinkedActions {
  events: Array<{
    id: string;
    event_time: string;
    event_purpose: string;
    status: string;
    notes: string | null;
    assigned_operator_id: string | null;
    assigned_operator_name: string | null;
    booked_by_operator_id: string | null;
    booked_by_operator_name: string | null;
    completed_by_operator_id: string | null;
    completed_at: string | null;
    no_show_at: string | null;
    rescheduled_at: string | null;
    reschedule_count: number | null;
    created_at: string;
  }>;
  relationship_changes: Array<{
    id: string;
    entity_type: string;
    entity_id: string;
    previous_status: string | null;
    new_status: string | null;
    reason: string | null;
    notes: string | null;
    changed_by_operator_id: string | null;
    changed_by_name: string | null;
    created_at: string;
  }>;
  suppressions: Array<{
    id: string;
    channel: string;
    scope: string;
    reason: string | null;
    created_at: string;
  }>;
  outcome_submissions: Array<{
    id: string;
    submission_type: string;
    business_outcome: string;
    previous_outcome: string | null;
    previous_outcome_source: string | null;
    correction_reason: string | null;
    actor_operator_id: string | null;
    actor_name: string | null;
    created_at: string;
  }>;
  meaningful_interaction: Record<string, any> | null;
}

export interface CallDetail {
  call: CallItem;
  contact: CallContactContext;
  notes: CallNoteItem[];
  obligations: CallObligationSummary[];
  recent_calls: CallItem[];
  recent_messages: RecentMessageItem[];
  associated_context: Record<string, unknown>;
  linked_actions?: CallLinkedActions;
}

export interface NeedsCallbackItem {
  id: string;
  state: string;
  origin: string;
  phone_key: string;
  contact_phone: string | null;
  contact_type: CallContactType | null;
  contact_type_label: string;
  contact_id: string | null;
  contact_name: string;
  context_key: string;
  source_count: number;
  first_missed_at: string | null;
  last_missed_at: string | null;
  first_required_attention_at: string;
  last_activity_at: string | null;
  attempt_count: number;
  last_attempt_at: string | null;
  assigned_operator_id: string | null;
  assigned_operator_name: string | null;
  assignment_source: string | null;
  relationship_owner_id: string | null;
  relationship_owner_name: string | null;
  relationship_status: string | null;
  scheduled_event_id: string | null;
  scheduled_for: string | null;
  is_overdue: boolean;
  legacy_source_list_id: string | null;
}

export interface NeedsCallbackResponse {
  items: NeedsCallbackItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface CallbackPermissions {
  can_call: boolean;
  can_claim: boolean;
  can_assign: boolean;
  can_release: boolean;
  can_schedule: boolean;
  can_note: boolean;
  can_associate: boolean;
  can_create_contact: boolean;
  can_classify: boolean;
  can_resolve: boolean;
  can_dismiss: boolean;
  can_reopen: boolean;
  can_view_history: boolean;
}

export interface CallbackItem extends NeedsCallbackItem {
  first_addressed_at?: string | null;
  first_addressed_by_operator_id?: string | null;
  first_successful_contact_at?: string | null;
  first_successful_contact_by_operator_id?: string | null;
  last_attempt_by_operator_id?: string | null;
  acknowledged_at?: string | null;
  assigned_at?: string | null;
  assigned_by_operator_id?: string | null;
  scheduled_event_time?: string | null;
  scheduled_event_notes?: string | null;
  scheduled_event_status?: string | null;
  scheduled_by_operator_id?: string | null;
  overdue_notified_at?: string | null;
  resolved_at?: string | null;
  resolved_by_operator_id?: string | null;
  resolution_reason?: string | null;
  resolution_channel?: string | null;
  dismissed_at?: string | null;
  dismissed_by_operator_id?: string | null;
  dismissal_reason?: string | null;
  dismissal_notes?: string | null;
  reopened_count?: number;
  last_reopened_at?: string | null;
  merged_into_obligation_id?: string | null;
  is_restricted?: boolean;
  restriction_reasons?: string[];
  restriction_details?: string[];
  classifications?: Array<Record<string, unknown>>;
  identity_uncertain?: boolean;
  permissions?: CallbackPermissions;
}

export interface CallbackListResponse {
  items: CallbackItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
}

export interface CallbackSummary {
  badge: number;
  personal: number;
  unassigned: number;
  scheduled: number;
  overdue: number;
  restricted: number;
  needs_callback: number;
  actionable: number;
  open_total: number;
}

export interface CallbackQuery {
  state?: string;
  responsibility?: CallResponsibility;
  contact_type?: string | null;
  restricted?: string | null;
  q?: string | null;
  page?: number;
  per_page?: number;
}

export interface CallbackNote {
  id: string;
  body: string;
  author_operator_id: string | null;
  author_name: string | null;
  created_at: string;
}

export interface CallbackDetailResponse {
  obligation: CallbackItem;
  calls: CallItem[];
  notes: CallbackNote[];
  candidates: CallCandidate[];
  merged?: boolean;
  merged_from_obligation_id?: string | null;
  merged_into_obligation_id?: string | null;
}

export interface CallbackTimelineSource {
  id: string;
  source_type: string;
  source_id: string;
  source_role: string;
  occurred_at: string | null;
  created_at: string;
  call_sid?: string | null;
  direction?: string | null;
  provider_status?: string | null;
  disposition?: string | null;
  result_label?: string | null;
  duration?: number | null;
  inbound_handling?: string | null;
  initiated_by_name?: string | null;
  answered_by_name?: string | null;
}

export interface CallbackTimelineEvent {
  id: string;
  event_type: string;
  from_state: string | null;
  to_state: string | null;
  actor_operator_id: string | null;
  actor_name: string | null;
  previous_assignee_operator_id: string | null;
  previous_assignee_name: string | null;
  new_assignee_operator_id: string | null;
  new_assignee_name: string | null;
  source_type: string | null;
  source_id: string | null;
  reason: string | null;
  metadata: Record<string, unknown> | string | null;
  created_at: string;
}

export interface CallbackTimelineResponse {
  sources: CallbackTimelineSource[];
  events: CallbackTimelineEvent[];
  notes: CallbackNote[];
  merged_obligation_ids: string[];
}

export interface CallbackPostCallPrompt {
  obligationId: string;
  callSid: string | null;
  source: 'inbound' | 'outbound';
  connected: boolean;
  label?: string;
}

export interface LegacyReviewItem {
  id: string;
  organization_id: string | null;
  legacy_list_id: string;
  entity_type: CallContactType | null;
  entity_id: string | null;
  contact_name: string | null;
  contact_phone: string | null;
  latest_missed_at: string | null;
  reason: string;
  status: string;
  evidence: string | null;
  obligation_id: string | null;
  created_at: string;
  reviewed_at: string | null;
}

export interface ObligationDetail {
  obligation: NeedsCallbackItem;
  calls: CallItem[];
  notes: CallNoteItem[];
}

export interface CallFilterOptions {
  operators: Array<{ id: string; name: string; role?: string }>;
  campaigns: Array<{ id: string; name: string }>;
  markets: string[];
  contact_types: Array<{ value: string; label: string }>;
  outcomes: Array<{ value: string; label: string }>;
  resolution_statuses: string[];
  relationship_statuses: string[];
  directions: string[];
}

export interface CallsQuery {
  page?: number;
  per_page?: number;
  view?: 'all' | 'missed' | 'inbound' | 'outbound' | 'unknown';
  responsibility?: CallResponsibility;
  operator_id?: string | null;
  date_from?: string | null;
  date_to?: string | null;
  contact_type?: string | null;
  direction?: string | null;
  outcome?: string | null;
  outcome_state?: string | null;
  resolution_status?: string | null;
  campaign?: string | null;
  market?: string | null;
  relationship_status?: string | null;
  q?: string | null;
}

export interface NeedsCallbackQuery {
  page?: number;
  per_page?: number;
  responsibility?: CallResponsibility;
  operator_id?: string | null;
  date_from?: string | null;
  date_to?: string | null;
  contact_type?: string | null;
  campaign?: string | null;
  market?: string | null;
  relationship_status?: string | null;
  q?: string | null;
}

export const PRIMARY_VIEW_OPTIONS: ReadonlyArray<{ value: CallViewTab; label: string }> = [
  { value: 'all', label: 'All Calls' },
  { value: 'needs_callback', label: 'Callbacks' },
  { value: 'missed', label: 'Missed' },
  { value: 'unknown', label: 'Unknown Callers' },
];

export const CALLBACK_TAB_OPTIONS: ReadonlyArray<{ value: CallbackTab; label: string }> = [
  { value: 'needs_callback', label: 'Outstanding' },
  { value: 'scheduled', label: 'Scheduled' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
  { value: 'restricted', label: 'Restricted' },
  { value: 'legacy_review', label: 'Legacy Review' },
];

export const DISMISSAL_REASON_LABELS: Record<string, string> = {
  duplicate: 'Duplicate',
  spam: 'Spam',
  wrong_number: 'Wrong number',
  vendor: 'Vendor',
  already_handled: 'Already handled',
  no_action_required: 'No action required',
  other: 'Other',
};

export const CALLBACK_SOURCE_ROLE_LABELS: Record<string, string> = {
  missed_call: 'Missed call',
  callback_attempt: 'Callback attempt',
  inbound_message: 'Inbound message',
  outbound_message: 'Outbound message',
  scheduled_event: 'Scheduled follow-up',
  resolution: 'Resolution communication',
  manual: 'Manual/legacy evidence',
  forwarded_call: 'Forwarded call',
  inbound_answered: 'Inbound answered call',
};

export const RESPONSIBILITY_LABELS: Record<CallResponsibility, string> = {
  all: 'All Calls',
  my_calls: 'My Calls',
  my_relationships: 'My Relationships',
  assigned_to_me: 'Assigned to Me',
  unassigned: 'Unassigned',
  team: 'Team Calls',
  employee: 'Specific Employee',
};

export const CALLBACK_STATE_LABELS: Record<string, string> = {
  needs_callback: 'Needs Callback',
  scheduled: 'Scheduled',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
  do_not_contact: 'Do Not Contact',
  needs_response: 'Needs Response',
  awaiting_reply: 'Awaiting Reply',
};

export const RESOLUTION_STATUS_LABELS: Record<string, string> = {
  needs_callback: 'Needs Callback',
  scheduled: 'Scheduled',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
  none: 'No linked callback',
};

export function callStateLabel(state: string | null | undefined): string {
  if (!state) return 'Unknown';
  return CALLBACK_STATE_LABELS[state] ?? state.replace(/_/g, ' ');
}

export function resolutionLabel(value: string | null | undefined): string {
  if (!value) return 'Unknown';
  return RESOLUTION_STATUS_LABELS[value] ?? value.replace(/_/g, ' ');
}

export function contactTypeLabel(value: string | null): string {
  if (value === 'agent') return 'Agent';
  if (value === 'buyer') return 'Buyer';
  if (value === 'lead') return 'Seller prospect';
  return 'Unknown caller';
}

export function contactPath(type: CallContactType | null, id: string | null): string | null {
  if (!type || !id) return null;
  if (type === 'agent') return `/agents?agent=${encodeURIComponent(id)}`;
  if (type === 'buyer') return `/buyers/${encodeURIComponent(id)}`;
  return `/leads/${encodeURIComponent(id)}`;
}

export function messagesPath(
  type: CallContactType | null,
  id: string | null,
  name?: string | null,
  phone?: string | null,
): string | null {
  if (!type || !id) return null;
  // Messages deep links normalize 'lead' to the backend 'prospect' kind.
  const params = new URLSearchParams();
  params.set('contact', `${type}:${id}`);
  if (name) params.set('name', name);
  if (phone) params.set('phone', phone);
  return `/messages?${params.toString()}`;
}

export function formatCallDuration(seconds: number): string {
  const total = Math.max(0, Number(seconds) || 0);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins === 0) return `${secs}s`;
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${hours}h ${rem}m ${secs}s`;
  }
  return `${mins}m ${secs}s`;
}

export function resultBadgeVariant(resultCode: string): 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'ghost' {
  if (resultCode === 'productive_conversation' || resultCode === 'answered' || resultCode === 'brief_contact') return 'success';
  if (resultCode === 'missed' || resultCode === 'no_answer' || resultCode === 'voicemail' || resultCode === 'busy') return 'warning';
  if (resultCode === 'failed' || resultCode === 'do_not_contact' || resultCode === 'wrong_number') return 'error';
  if (resultCode === 'requested_callback' || resultCode === 'not_interested' || resultCode === 'in_progress') return 'info';
  return 'ghost';
}

export function formatElapsedSince(iso: string | null | undefined, nowMs: number = Date.now()): string {
  if (!iso) return '—';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - then) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

export function formatTimestamp(value: string | null | undefined): string {
  if (!value) return '—';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return value;
  return dt.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
