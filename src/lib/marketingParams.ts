/**
 * frontend/src/lib/marketingParams.ts
 *
 * Structured parameter catalog for the Marketing multi-step forms. Replaces the
 * old free-form JSON textarea with typed, anticipated inputs so operators fill
 * in real fields instead of hand-writing JSON.
 *
 * Two catalogs:
 *  - Buyer broadcasts: the property-flier fields (offering, site/zoning,
 *    parcel/utilities) — the parameters a generated flier will consume later.
 *  - Agent offers: per-offer-type terms mirroring the offer/LOI vocabulary
 *    (backend/loi/schemas.py + OfferModal.tsx): Cash, Subject-To, Seller
 *    Finance.
 *
 * Values are held as strings in the form and normalized to typed numbers on
 * submit (`serializeParams`); empty fields are dropped so stored `params`
 * stay clean. Keys align with the offer-domain field names so a later
 * auto-generation phase can consume them directly.
 */

import type { MarketingEntryKind, MarketingOfferType } from './types';

export type ParamFieldType = 'currency' | 'number' | 'percent' | 'date' | 'text' | 'textarea';

export interface ParamField {
  key: string;
  label: string;
  type: ParamFieldType;
  hint?: string;
  placeholder?: string;
  required?: boolean;
  min?: number;
  max?: number;
  defaultValue?: string;
}

export interface ParamGroup {
  title: string;
  description?: string;
  fields: ParamField[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Buyer broadcast — property flier parameters
// ─────────────────────────────────────────────────────────────────────────────

export const FLIER_PARAM_GROUPS: ParamGroup[] = [
  {
    title: 'Offering',
    description: 'The headline numbers a buyer sees first.',
    fields: [
      { key: 'asking_price', label: 'Asking price', type: 'currency', placeholder: '525000', required: true },
      { key: 'property_type', label: 'Property type', type: 'text', placeholder: 'Land, SFR, Multifamily…' },
      { key: 'units_permitted', label: 'Units permitted by right', type: 'number', placeholder: '6' },
      { key: 'site_area_acres', label: 'Site area (acres)', type: 'number', placeholder: '0.40' },
      { key: 'summary', label: 'Offering summary', type: 'textarea', placeholder: 'One line shown on the cover.' },
    ],
  },
  {
    title: 'Site & Zoning',
    fields: [
      { key: 'county', label: 'County', type: 'text', placeholder: 'Davidson' },
      { key: 'zoning_code', label: 'Zoning code', type: 'text', placeholder: 'RM15A' },
      { key: 'zoning_description', label: 'Zoning description', type: 'text' },
      { key: 'permitted_density', label: 'Permitted density', type: 'text', placeholder: '15 units/acre' },
      { key: 'lot_area_sf', label: 'Lot area (SF)', type: 'number', placeholder: '17300' },
      { key: 'frontage_ft', label: 'Frontage (ft)', type: 'number', placeholder: '97' },
      { key: 'depth_ft', label: 'Depth (ft)', type: 'number' },
    ],
  },
  {
    title: 'Parcel & Utilities',
    fields: [
      { key: 'parcel_id', label: 'Parcel ID / APN', type: 'text', placeholder: '069-12-0-070.00' },
      { key: 'existing_improvement', label: 'Existing improvement', type: 'text' },
      { key: 'water', label: 'Water', type: 'text', placeholder: 'Public' },
      { key: 'sewer', label: 'Sewer', type: 'text', placeholder: 'Public' },
      { key: 'electric_gas', label: 'Electric & gas', type: 'text', placeholder: 'At street' },
      { key: 'street', label: 'Street', type: 'text' },
      { key: 'topography', label: 'Topography', type: 'text', placeholder: 'Flat' },
      { key: 'restrictions', label: 'Restrictions', type: 'text', placeholder: 'None' },
    ],
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// Agent offer — per-offer-type terms (mirrors loi/schemas.py)
// ─────────────────────────────────────────────────────────────────────────────

const OFFER_NOTES_GROUP: ParamGroup = {
  title: 'Notes',
  fields: [
    {
      key: 'notes',
      label: 'Additional terms / notes',
      type: 'textarea',
      hint: 'Anything that needs saying beyond the structured terms above.',
    },
  ],
};

export const OFFER_PARAM_GROUPS: Record<MarketingOfferType, ParamGroup[]> = {
  Cash: [
    {
      title: 'Cash Offer Terms',
      fields: [
        { key: 'purchase_price', label: 'Purchase price', type: 'currency', required: true },
        { key: 'earnest_money_deposit', label: 'Earnest money deposit', type: 'currency', required: true },
        { key: 'closing_date', label: 'Closing date', type: 'date', required: true },
        { key: 'due_diligence_days', label: 'Due diligence (days)', type: 'number', defaultValue: '30', min: 1, max: 90 },
      ],
    },
    OFFER_NOTES_GROUP,
  ],
  'Subject-To': [
    {
      title: 'Subject-To Terms',
      description: 'Take over the existing financing.',
      fields: [
        { key: 'purchase_price', label: 'Purchase price', type: 'currency' },
        { key: 'cash_to_seller', label: 'Cash to seller', type: 'currency' },
        { key: 'arrears_to_be_paid', label: 'Arrears to be paid', type: 'currency' },
        { key: 'estimated_principal_balance', label: 'Estimated principal balance', type: 'currency', required: true },
        { key: 'existing_monthly_payment', label: 'Existing monthly payment (PITI)', type: 'currency', required: true },
        { key: 'existing_interest_rate', label: 'Existing interest rate (%)', type: 'percent' },
        { key: 'loan_servicer', label: 'Loan servicer', type: 'text' },
        { key: 'loan_number', label: 'Loan number', type: 'text' },
        { key: 'due_diligence_days', label: 'Due diligence (days)', type: 'number', defaultValue: '30', min: 1, max: 90 },
      ],
    },
    OFFER_NOTES_GROUP,
  ],
  'Seller Finance': [
    {
      title: 'Seller Finance Terms',
      fields: [
        { key: 'total_purchase_price', label: 'Total purchase price', type: 'currency', required: true },
        { key: 'down_payment', label: 'Down payment', type: 'currency', required: true },
        { key: 'interest_rate', label: 'Interest rate (%)', type: 'percent', defaultValue: '4' },
        { key: 'amortization_months', label: 'Amortization (months)', type: 'number', defaultValue: '360', min: 1, max: 480 },
        { key: 'balloon_months', label: 'Balloon (months)', type: 'number', defaultValue: '60', min: 1, max: 180 },
        { key: 'closing_date', label: 'Closing date', type: 'date' },
      ],
    },
    OFFER_NOTES_GROUP,
  ],
};

/** Parameter groups for an entry kind (offer groups need a chosen offer type). */
export function paramGroupsFor(
  kind: MarketingEntryKind,
  offerType: MarketingOfferType | '' | null,
): ParamGroup[] {
  if (kind === 'buyer_broadcast') return FLIER_PARAM_GROUPS;
  if (!offerType) return [];
  return OFFER_PARAM_GROUPS[offerType] ?? [];
}

/** Flatten a group list into its field definitions. */
export function fieldsFor(groups: ParamGroup[]): ParamField[] {
  return groups.flatMap((g) => g.fields);
}

/** Seed form values from a stored params object, defaulting per field. */
export function initialParamValues(
  groups: ParamGroup[],
  stored: Record<string, unknown> | null | undefined,
): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fieldsFor(groups)) {
    const raw = stored ? stored[field.key] : undefined;
    values[field.key] = raw === undefined || raw === null ? (field.defaultValue ?? '') : String(raw);
  }
  return values;
}

/**
 * Normalize string form values into a typed params object. Empty fields are
 * dropped; numeric types coerce and non-finite values are skipped.
 */
export function serializeParams(
  groups: ParamGroup[],
  values: Record<string, string>,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const field of fieldsFor(groups)) {
    const raw = (values[field.key] ?? '').trim();
    if (raw === '') continue;
    if (field.type === 'number' || field.type === 'currency' || field.type === 'percent') {
      const num = Number(raw.replace(/[$,%\s,]/g, ''));
      if (!Number.isFinite(num)) continue;
      params[field.key] = num;
    } else {
      params[field.key] = raw;
    }
  }
  return params;
}

/** Validate required/range rules; returns a key -> message error map. */
export function validateParams(
  groups: ParamGroup[],
  values: Record<string, string>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const field of fieldsFor(groups)) {
    const raw = (values[field.key] ?? '').trim();
    if (field.required && raw === '') {
      errors[field.key] = `${field.label} is required.`;
      continue;
    }
    if (raw === '') continue;
    if (field.type === 'number' || field.type === 'currency' || field.type === 'percent') {
      const num = Number(raw.replace(/[$,%\s,]/g, ''));
      if (!Number.isFinite(num)) {
        errors[field.key] = 'Enter a valid number.';
      } else if (field.min !== undefined && num < field.min) {
        errors[field.key] = `Must be at least ${field.min}.`;
      } else if (field.max !== undefined && num > field.max) {
        errors[field.key] = `Must be at most ${field.max}.`;
      }
    }
  }
  return errors;
}
