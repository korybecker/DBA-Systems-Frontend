/**
 * frontend/src/lib/relationships.ts
 *
 * Frontend vocabulary/helpers for the Phase 1 relationship lifecycle and
 * acquisition attribution. Display labels/definitions mirror
 * backend/core/relationships.py and backend/core/acquisition.py; numeric
 * maintenance defaults are fetched from GET /api/relationships/config by the
 * relationship config hook so business defaults stay centrally owned by the
 * backend (these fallbacks exist only so first paint has labels).
 */

import type {
  AcquisitionMethod,
  RelationshipStatus,
  SharedRelationshipFields,
} from './types';

export const RELATIONSHIP_STATUSES: RelationshipStatus[] = [
  'Cold',
  'Nurture',
  'Active',
  'Dormant',
  'Disqualified',
];

export const RELATIONSHIP_STATUS_LABELS: Record<RelationshipStatus, string> = {
  Cold: 'Cold',
  Nurture: 'Nurture',
  Active: 'Active',
  Dormant: 'Dormant',
  Disqualified: 'Disqualified',
};

export const RELATIONSHIP_STATUS_DEFINITIONS: Record<RelationshipStatus, string> = {
  Cold: 'No established ongoing business relationship exists.',
  Nurture: 'A relationship worth deliberately developing has been identified.',
  Active:
    'An established ongoing business relationship exists with meaningful business potential or activity.',
  Dormant:
    'A previously established relationship currently requires less frequent attention or reactivation.',
  Disqualified:
    'DBA has deliberately determined that pursuing this relationship is inappropriate or commercially unsuitable.',
};

export const DEFAULT_MAINTENANCE_INTERVAL_DAYS: Record<RelationshipStatus, number | null> = {
  Cold: null,
  Nurture: 45,
  Active: 21,
  Dormant: 90,
  Disqualified: null,
};

export interface RelationshipReasonOption {
  id: string;
  label: string;
}

export const NURTURE_REASONS: RelationshipReasonOption[] = [
  { id: 'potential_future_inventory', label: 'Potential future inventory' },
  { id: 'interested_in_working_with_dba', label: 'Interested in working with DBA' },
  { id: 'requested_future_contact', label: 'Requested future contact' },
  { id: 'potential_investor_relationship', label: 'Potential investor relationship' },
  { id: 'future_purchasing_availability', label: 'Future purchasing availability' },
  { id: 'other', label: 'Other' },
];

export const DISQUALIFICATION_REASONS: RelationshipReasonOption[] = [
  { id: 'irrelevant_business_activity', label: 'Irrelevant business activity' },
  { id: 'no_applicable_investment_interest', label: 'No applicable investment interest' },
  { id: 'invalid_commercial_fit', label: 'Invalid commercial fit' },
  { id: 'unwilling_to_work_with_dba', label: 'Unwilling to work with DBA' },
  { id: 'other', label: 'Other' },
];

export function reasonsForStatus(status: string): RelationshipReasonOption[] {
  if (status === 'Nurture') return NURTURE_REASONS;
  if (status === 'Disqualified') return DISQUALIFICATION_REASONS;
  return [];
}

export function statusRequiresReason(status: string): boolean {
  return status === 'Disqualified';
}

export const ACQUISITION_METHOD_LABELS: Record<AcquisitionMethod, string> = {
  listing_scrape: 'Listing Scrape',
  directory_scrape: 'Directory Scrape',
  csv_import: 'CSV Import',
  website_registration: 'Website Registration',
  referral: 'Referral',
  inbound: 'Inbound',
  manual_entry: 'Manual Entry',
  prospect_conversion: 'Prospect Conversion',
  other: 'Other',
  unknown: 'Unknown',
};

export const ACQUISITION_METHOD_OPTIONS: Array<{ id: AcquisitionMethod; label: string }> = (
  Object.keys(ACQUISITION_METHOD_LABELS) as AcquisitionMethod[]
).map((id) => ({ id, label: ACQUISITION_METHOD_LABELS[id] }));

export function acquisitionMethodLabel(method: string | null | undefined): string {
  if (!method) return 'Unknown';
  return (
    ACQUISITION_METHOD_LABELS[method as AcquisitionMethod] ||
    method.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** Normalize legacy values for display; unknown/missing maps to Cold. */
export function normalizeRelationshipStatus(value: string | null | undefined): RelationshipStatus {
  if (!value) return 'Cold';
  if (value === 'Active Deals' || value === 'active deals') return 'Active';
  const found = RELATIONSHIP_STATUSES.find((s) => s.toLowerCase() === String(value).toLowerCase());
  return found || 'Cold';
}

export function relationshipStatusBadgeVariant(
  status: string | null | undefined,
): 'success' | 'warning' | 'info' | 'error' | 'neutral' {
  switch (normalizeRelationshipStatus(status)) {
    case 'Active':
      return 'success';
    case 'Nurture':
      return 'warning';
    case 'Dormant':
      return 'info';
    case 'Disqualified':
      return 'error';
    default:
      return 'neutral';
  }
}

export interface MaintenanceSummary {
  label: string;
  overdue: boolean;
  commitmentAt: string | null;
  commitmentPending: boolean;
  commitmentOverdue: boolean;
  dueAt: string | null;
}

/** Display helper built from server-derived maintenance fields. */
export function describeMaintenance(entity: SharedRelationshipFields): MaintenanceSummary {
  if (entity.commitment_overdue && entity.next_commitment_at) {
    return {
      label: `Commitment overdue (${new Date(entity.next_commitment_at).toLocaleDateString()})`,
      overdue: false,
      commitmentAt: entity.next_commitment_at,
      commitmentPending: true,
      commitmentOverdue: true,
      dueAt: entity.maintenance_due_at ?? null,
    };
  }
  if (entity.commitment_pending && entity.next_commitment_at) {
    return {
      label: `Scheduled commitment (${new Date(entity.next_commitment_at).toLocaleDateString()})`,
      overdue: false,
      commitmentAt: entity.next_commitment_at,
      commitmentPending: true,
      commitmentOverdue: false,
      dueAt: entity.maintenance_due_at ?? null,
    };
  }
  if (entity.maintenance_overdue && entity.maintenance_due_at) {
    return {
      label: `Check-in overdue (${new Date(entity.maintenance_due_at).toLocaleDateString()})`,
      overdue: true,
      commitmentAt: null,
      commitmentPending: false,
      commitmentOverdue: false,
      dueAt: entity.maintenance_due_at,
    };
  }
  if (entity.maintenance_due_at) {
    return {
      label: `Next check-in ${new Date(entity.maintenance_due_at).toLocaleDateString()}`,
      overdue: false,
      commitmentAt: null,
      commitmentPending: false,
      commitmentOverdue: false,
      dueAt: entity.maintenance_due_at,
    };
  }
  return {
    label: 'No recurring maintenance',
    overdue: false,
    commitmentAt: null,
    commitmentPending: false,
    commitmentOverdue: false,
    dueAt: null,
  };
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
