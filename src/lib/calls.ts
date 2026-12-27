/**
 * frontend/src/lib/calls.ts
 *
 * Phase 2B Calls workspace contracts and vocabulary. The backend mirror lives
 * in backend/calls/constants.py and backend/calls/schemas.py — update together.
 */

export type CallDirection = 'inbound' | 'outbound';
export type CallContactType = 'agent' | 'buyer' | 'lead';
export type CallViewTab = 'all' | 'needs_callback' | 'missed' | 'unknown';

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
  result_code: string;
  result_label: string;
  legacy_disposition: string | null;
  provider_status: string | null;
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

export interface CallDetail {
  call: CallItem;
  contact: CallContactContext;
  notes: CallNoteItem[];
  obligations: CallObligationSummary[];
  recent_calls: CallItem[];
  recent_messages: RecentMessageItem[];
  associated_context: Record<string, unknown>;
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
  { value: 'needs_callback', label: 'Needs Callback' },
  { value: 'missed', label: 'Missed' },
  { value: 'unknown', label: 'Unknown Callers' },
];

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
