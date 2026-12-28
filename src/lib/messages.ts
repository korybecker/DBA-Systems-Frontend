/**
 * frontend/src/lib/messages.ts
 *
 * Phase 2E Messages workspace vocabulary and formatting helpers. Mirrors the
 * backend workspace view/response-state contract and keeps labels centralized
 * so presenters stay presentational.
 */

import type {
  SmsResponseState,
  SmsWorkspaceView,
} from '../api/client';

export interface MessagesViewOption {
  value: SmsWorkspaceView;
  label: string;
  countKey: keyof import('../api/client').SmsWorkspaceCounts;
}

export const PRIMARY_MESSAGES_VIEWS: MessagesViewOption[] = [
  { value: 'needs_response', label: 'Needs Response', countKey: 'needs_response' },
  { value: 'mine', label: 'Mine', countKey: 'mine' },
  { value: 'unassigned', label: 'Unassigned', countKey: 'unassigned' },
  { value: 'awaiting', label: 'Awaiting Customer', countKey: 'awaiting' },
  { value: 'scheduled', label: 'Scheduled', countKey: 'scheduled' },
  { value: 'overdue', label: 'Overdue', countKey: 'overdue' },
  { value: 'all', label: 'All Conversations', countKey: 'all' },
];

export const SECONDARY_MESSAGES_VIEWS: MessagesViewOption[] = [
  { value: 'unread', label: 'Unread', countKey: 'unread' },
  { value: 'unknown', label: 'Unknown Senders', countKey: 'unknown' },
  { value: 'resolved', label: 'Resolved', countKey: 'resolved' },
  { value: 'dismissed', label: 'Dismissed', countKey: 'dismissed' },
  { value: 'restricted', label: 'Restricted', countKey: 'restricted' },
];

export const RESPONSE_STATE_LABELS: Record<SmsResponseState, string> = {
  needs_response: 'Needs Response',
  awaiting_reply: 'Awaiting Customer',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
  none: 'No open response',
};

export const DISMISS_REASON_LABELS: Record<string, string> = {
  duplicate: 'Duplicate',
  spam: 'Spam',
  wrong_number: 'Wrong number',
  vendor: 'Vendor',
  already_handled: 'Already handled',
  no_action_required: 'No action required',
  other: 'Other',
  do_not_contact: 'Do Not Contact',
};

export const RESOLVE_REASON_LABELS: Record<string, string> = {
  mark_addressed: 'Mark addressed',
  replied: 'Replied via SMS',
  phone_call: 'Resolved by phone call',
  appointment_booked: 'Appointment booked',
  callback_resolved: 'Callback resolved',
  meeting: 'Resolved in person/meeting',
  no_longer_needed: 'No longer needed',
  other: 'Other (add notes)',
};

export const SCHEDULE_TYPE_LABELS: Record<'follow_up' | 'callback' | 'appointment', string> = {
  follow_up: 'Follow-up',
  callback: 'Callback',
  appointment: 'Appointment',
};

export function responseBadgeVariant(state: SmsResponseState): 'error' | 'warning' | 'success' | 'info' | 'ghost' | 'outline' {
  if (state === 'needs_response') return 'warning';
  if (state === 'awaiting_reply') return 'info';
  if (state === 'resolved') return 'success';
  if (state === 'dismissed') return 'ghost';
  return 'outline';
}

export function deliveryLabel(status: string | null | undefined, providerStatus?: string | null): string {
  const raw = (providerStatus || status || '').toLowerCase();
  if (raw === 'delivered') return 'Delivered';
  if (raw === 'failed') return 'Failed';
  if (raw === 'undelivered') return 'Undelivered';
  if (raw === 'accepted') return 'Accepted';
  if (raw === 'queued') return 'Queued';
  if (raw === 'sent') return 'Sent';
  return raw ? raw[0].toUpperCase() + raw.slice(1) : 'Unknown';
}

export function minutesToTimeInput(minutes: number): string {
  const clamped = Math.max(0, Math.min(1439, Number(minutes) || 0));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function timeInputToMinutes(value: string): number {
  const [h, m] = String(value || '00:00').split(':').map((x) => Number(x));
  return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
}

/** Normalize the legacy `contact=lead:id` deep link to the SMS kind. */
export function normalizeContactKind(value: string | null | undefined): 'prospect' | 'agent' | 'buyer' | null {
  if (value === 'lead' || value === 'prospect') return 'prospect';
  if (value === 'agent') return 'agent';
  if (value === 'buyer') return 'buyer';
  return null;
}

export function newClientRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `req-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
