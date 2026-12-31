/**
 * frontend/src/lib/timeline.ts
 *
 * Shared Phase 5A contact timeline types, labels and presentation helpers.
 * Mirrors backend/timeline/service.py response shapes.
 */

export type ContactType = 'agent' | 'buyer' | 'lead';

export type TimelineCategory =
  | 'calls'
  | 'sms'
  | 'commitments'
  | 'notes'
  | 'relationship'
  | 'property'
  | 'deal'
  | 'bulk';

export interface TimelineActor {
  operator_id: string | null;
  name: string;
  legacy?: boolean;
}

export interface TimelineRelatedEvent {
  event_id: string;
  event_type: string;
  occurred_at?: string | null;
  recorded_at?: string | null;
  performed_by?: TimelineActor | null;
  recorded_by?: TimelineActor | null;
  summary: string;
  status?: string | null;
  metadata?: Record<string, any>;
  provenance?: string;
}

export interface TimelineEvent {
  event_id: string;
  event_type: string;
  category: TimelineCategory | string;
  occurred_at: string;
  recorded_at?: string | null;
  performed_by?: TimelineActor | null;
  recorded_by?: TimelineActor | null;
  summary: string;
  status?: string | null;
  source: { entity: string; record_id: string };
  context?: Record<string, any>;
  evidence?: Record<string, any> | null;
  detail_href?: string | null;
  related_events?: TimelineRelatedEvent[];
  metadata?: Record<string, any>;
  provenance?: string;
}

export interface TimelineContact {
  type: ContactType;
  id: string;
  name: string;
  subtitle?: string | null;
  phone?: string | null;
  owner_operator_id?: string | null;
  href: string;
}

export interface UpcomingCommitment {
  commitment_id: string;
  commitment_type: string;
  status: string;
  scheduled_for?: string | null;
  due_at?: string | null;
  summary: string;
  assigned_operator?: TimelineActor | null;
  source_entity: string;
  source_record_id: string;
  detail_href?: string | null;
  contact?: { type: ContactType; id: string };
  [key: string]: any;
}

export interface ContactTimelineResponse {
  contact: TimelineContact;
  categories: string[];
  items: TimelineEvent[];
  next_cursor: string | null;
  has_more: boolean;
  upcoming_commitments: UpcomingCommitment[];
  generated_at: string;
}

export const TIMELINE_CATEGORY_LABELS: Record<TimelineCategory, string> = {
  calls: 'Calls',
  sms: 'SMS',
  commitments: 'Commitments',
  notes: 'Notes',
  relationship: 'Relationship',
  property: 'Property',
  deal: 'Deal',
  bulk: 'Bulk communications',
};

export const TIMELINE_CATEGORIES: TimelineCategory[] = [
  'calls',
  'sms',
  'commitments',
  'notes',
  'relationship',
  'property',
  'deal',
  'bulk',
];

export function timelineCategoryLabel(category: string): string {
  return (TIMELINE_CATEGORY_LABELS as Record<string, string>)[category] || category;
}

export function timelineItemLabel(item: TimelineEvent): string {
  const type = item.event_type || '';
  if (type === 'call') {
    const dir = item.metadata?.direction === 'inbound' ? 'Inbound call' : 'Outbound call';
    return dir;
  }
  if (type === 'sms_inbound') return 'Inbound SMS';
  if (type === 'sms_outbound') return 'Outbound SMS';
  if (type.startsWith('call_outcome')) return 'Call outcome';
  if (type === 'internal_note') return 'Internal note';
  if (type === 'meaningful_conversation_confirmed') return 'Meaningful conversation';
  if (type.endsWith('_scheduled')) return 'Scheduled';
  if (type.endsWith('_rescheduled')) return 'Rescheduled';
  if (type.endsWith('_completed')) return 'Completed';
  if (type.endsWith('_canceled')) return 'Canceled';
  if (type.endsWith('_no_show')) return 'No-show';
  if (type === 'callback_resolved') return 'Callback resolved';
  if (type === 'callback_dismissed') return 'Callback dismissed';
  if (type === 'callback_scheduled') return 'Callback scheduled';
  if (type === 'callback_requested') return 'Callback needed';
  if (type === 'relationship_status_changed') return 'Relationship status';
  if (type === 'contact_acquired') return 'Acquisition';
  if (type.startsWith('ownership_')) return 'Ownership';
  if (type.startsWith('lead_')) return 'Property';
  if (type.startsWith('document_')) return 'Document';
  if (type.startsWith('deal_')) return 'Deal';
  if (type.startsWith('sms_conversation_')) return 'SMS identity';
  if (type === 'bulk_sms') return 'Bulk SMS';
  if (type === 'bulk_marketing_email') return 'Bulk email';
  return type.replace(/_/g, ' ');
}

export function timelineStatusBadgeClass(status: string | null | undefined): string {
  const value = String(status || '').toLowerCase();
  if (/(resolved|completed|delivered|closed|verified|qualified|sent|active|signed)/.test(value)) {
    return 'badge-success';
  }
  if (/(overdue|failed|undelivered|error|canceled|declined|expired|no_show|fell_through)/.test(value)) {
    return 'badge-error';
  }
  if (/(scheduled|pending|queued|needs|due|upcoming|awaiting|interested|attempt)/.test(value)) {
    return 'badge-warning';
  }
  if (/(suppressed|skipped|dismissed|suppressed|legacy)/.test(value)) {
    return 'badge-ghost';
  }
  return 'badge-info';
}

export function commitmentTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    appointment: 'Appointment',
    callback: 'Callback',
    follow_up: 'Follow-up',
    sms_response: 'SMS response',
    sms_commitment: 'SMS commitment',
    relationship_check_in: 'Relationship check-in',
    parked_review: 'Parked review',
    handoff: 'Opportunity handoff',
    opportunity_handoff: 'Opportunity handoff',
    deal_handoff: 'Deal handoff',
    transaction_task: 'Transaction task',
    assignment_execution: 'Assignment agreement',
  };
  return labels[type] || type.replace(/_/g, ' ');
}

export function isSafeInternalHref(href: string | null | undefined): href is string {
  return typeof href === 'string' && href.startsWith('/') && !href.startsWith('//');
}

export interface CommitmentHrefPermissions {
  prospects: boolean;
  agents: boolean;
  buyers: boolean;
  dealContext?: boolean;
}

function isAuthorizedDealContextHref(href: string): boolean {
  try {
    const url = new URL(href, 'http://internal.local');
    if (url.pathname !== '/leads' && !url.pathname.startsWith('/leads/')) return false;
    const params = url.searchParams;
    return Boolean(
      params.get('deal')
      || params.get('task')
      || params.get('dealHandoff')
      || params.get('handoff'),
    );
  } catch {
    return false;
  }
}

export function commitmentTargetHref(
  item: CommitmentItem,
  permissions: CommitmentHrefPermissions,
): string | null {
  const href = item.action_url || item.detail_href || item.contact_href || null;
  if (!isSafeInternalHref(href)) return null;
  if (href === '/leads' || href.startsWith('/leads?') || href.startsWith('/leads/')
    || href === '/prospects' || href.startsWith('/prospects/') || href.startsWith('/prospects?')) {
    if (permissions.prospects) return href;
    if (permissions.dealContext && isAuthorizedDealContextHref(href)) return href;
    return null;
  }
  if (href === '/agents' || href.startsWith('/agents/') || href.startsWith('/agents?')) {
    return permissions.agents ? href : null;
  }
  if (href === '/buyers' || href.startsWith('/buyers/') || href.startsWith('/buyers?')) {
    return permissions.buyers ? href : null;
  }
  if (href === '/deals' || href.startsWith('/deals/') || href.startsWith('/deals?')) {
    return permissions.prospects || permissions.buyers || permissions.dealContext ? href : null;
  }
  return href;
}

export function formatCommitmentDue(
  value: string | null | undefined,
  timezone: string | undefined,
  immediate?: boolean,
): string {
  if (!value) return immediate ? 'Immediate' : 'No deadline';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return immediate ? 'Immediate' : value;
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timezone || undefined,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function timelineActorLabel(actor?: TimelineActor | null): string {
  if (!actor) return 'Unknown';
  return actor.legacy ? `${actor.name} (legacy)` : actor.name;
}

export interface CommitmentSourceError {
  source: string;
  message: string;
}

export interface CommitmentSummaryDomainCounts {
  due_today: number;
  overdue: number;
}

export interface CommitmentSummary {
  operator_id: string;
  generated_at: string;
  timezone: string;
  definitions: Record<string, string>;
  due_today: number;
  overdue: number;
  total_open: number;
  by_domain: Record<string, CommitmentSummaryDomainCounts>;
  domains: string[];
  includes_deal_commitments?: boolean;
  preview?: CommitmentItem[];
  errors?: CommitmentSourceError[];
}

export interface CommitmentItem {
  commitment_id: string;
  type: string;
  commitment_type: string;
  label: string;
  status: string;
  immediate?: boolean;
  contact_type: ContactType;
  contact_id: string;
  contact_name?: string | null;
  contact_phone?: string | null;
  assigned_operator_id?: string | null;
  assigning_operator_id?: string | null;
  relationship_owner_id?: string | null;
  created_at?: string | null;
  scheduled_for?: string | null;
  due_at?: string | null;
  deadline?: string | null;
  overdue?: boolean;
  due_today?: boolean;
  source_entity: string;
  source_record_id: string;
  detail_href?: string | null;
  action_url?: string | null;
  contact_href?: string | null;
  business_hours?: boolean;
  evidence?: Record<string, any>;
  [key: string]: any;
}

export interface CommitmentListResponse {
  items: CommitmentItem[];
  total: number;
  page: number;
  per_page: number;
  pages: number;
  timezone?: string;
  domains?: string[];
  includes_deal_commitments?: boolean;
  errors?: CommitmentSourceError[];
}
