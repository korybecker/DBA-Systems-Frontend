/**
 * frontend/src/lib/workQueues.ts
 *
 * Client helpers for Phase 3 work-queue Power Dialer scopes and per-user
 * continuous allocation preferences. Queue key filters are base64url JSON
 * understood by the backend for selection, eligibility summary and preflight.
 */

import type { InventoryDomain } from '../api/client';

export interface WorkDialerFilters {
  search?: string;
  market?: string;
  campaign_id?: string;
  source?: string;
  method?: string;
  status?: string;
  outcome?: string;
  readiness?: string;
  entity_ids?: string[];
}

function trimFilters(filters: WorkDialerFilters): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(filters || {})) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      const list = value.filter((v) => typeof v === 'string' && v.trim());
      if (list.length) cleaned[key] = list;
    } else if (typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) cleaned[key] = trimmed;
    } else {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

export function encodeWorkQueueKey(queueKey: string, filters: WorkDialerFilters = {}): string {
  const base = queueKey.startsWith('work:') ? queueKey : `work:${queueKey}`;
  const queue = base.slice(5).split(':')[0];
  const cleaned = trimFilters(filters);
  if (Object.keys(cleaned).length === 0) return `work:${queue}`;
  const json = JSON.stringify(cleaned);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  const payload = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `work:${queue}:${payload}`;
}

export function continuousPreferenceKeys(
  domain: InventoryDomain,
  organizationId: string | null | undefined,
  operatorId: string | null | undefined,
): { enabled: string; campaign: string } {
  const scope = `${organizationId || 'org'}_${operatorId || 'anon'}_${domain}`;
  return {
    enabled: `phase3_continuous_enabled_${scope}`,
    campaign: `phase3_continuous_campaign_${scope}`,
  };
}

export function formatRetryWindow(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '4 hours';
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  }
  return `${minutes} minutes`;
}

export function formatSourceLabel(source: string | null | undefined): string {
  const normalized = String(source || '').trim().toLowerCase().replace(/_/g, ' ');
  if (!normalized) return 'Unknown';
  const labels: Record<string, string> = {
    manual: 'Manual',
    propwire: 'PropWire',
    zillow: 'Zillow',
    'homes com': 'Homes.com',
    homes: 'Homes.com',
    facebook: 'Facebook',
    website: 'Website',
    referral: 'Referral',
  };
  return labels[normalized] || normalized.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatOutcomeLabel(outcome: string | null | undefined): string {
  const labels: Record<string, string> = {
    no_answer: 'No Answer',
    voicemail: 'Voicemail',
    busy: 'Busy',
    wrong_number: 'Wrong Number',
    brief_contact: 'Brief Contact',
    productive_conversation: 'Productive Conversation',
    requested_callback: 'Requested Callback',
    not_interested: 'Not Interested',
    do_not_contact: 'Do Not Contact',
    inbound_engagement: 'Inbound Engagement',
    sms_outreach: 'Individual Text Sent',
    legacy_worked: 'Previously Worked',
  };
  return outcome ? (labels[outcome] || outcome) : 'Not reached';
}
