/**
 * frontend/src/lib/buyBoxForm.ts
 *
 * Pure draft <-> API payload helpers for structured investment buy boxes
 * (Task 1.2). Shared by the full investor-profile editor and the compact
 * buyer-dialer quick-add form. All numeric inputs are held as strings in the
 * draft so "empty" stays distinguishable from 0; empty maps to NULL / [] on
 * the wire (unspecified criteria) — never to a default restriction.
 */

import type {
  BuyBoxCoverageScope,
  BuyBoxCriterion,
  BuyBoxOccupancyPreference,
  BuyBoxPropertyType,
  BuyBoxRenovationSeverity,
  BuyerBuyBox,
  BuyerBuyBoxPayload,
  BuyerFundingMethod,
} from './types';

export interface BuyBoxDraftMarket {
  city: string;
  state: string;
}

export interface BuyBoxFormDraft {
  name: string;
  is_active: boolean;
  investment_strategy: string;
  coverage_scope: BuyBoxCoverageScope;
  preferred_markets: BuyBoxDraftMarket[];
  preferred_zip_codes: string;
  excluded_zip_codes: string;
  /** One county per line as "County, ST" (or separated by semicolons). */
  counties: string;
  min_acquisition_price: string;
  max_acquisition_price: string;
  min_arv: string;
  max_arv: string;
  max_renovation_budget: string;
  max_percent_of_arv: string;
  min_projected_profit: string;
  min_bedrooms: string;
  max_bedrooms: string;
  min_bathrooms: string;
  max_bathrooms: string;
  min_square_feet: string;
  max_square_feet: string;
  min_year_built: string;
  max_year_built: string;
  min_lot_size_sqft: string;
  max_lot_size_sqft: string;
  property_types: BuyBoxPropertyType[];
  renovation_severities: BuyBoxRenovationSeverity[];
  occupancy_preferences: BuyBoxOccupancyPreference[];
  funding_preferences: BuyerFundingMethod[];
  additional_notes: string;
  last_confirmed_date: string;
  hard_requirements: BuyBoxCriterion[];
}

const MIN_MAX_PAIRS: Array<[keyof BuyBoxFormDraft, keyof BuyBoxFormDraft, string]> = [
  ['min_acquisition_price', 'max_acquisition_price', 'Minimum acquisition price cannot exceed maximum acquisition price.'],
  ['min_arv', 'max_arv', 'Minimum ARV cannot exceed maximum ARV.'],
  ['min_bedrooms', 'max_bedrooms', 'Minimum bedrooms cannot exceed maximum bedrooms.'],
  ['min_bathrooms', 'max_bathrooms', 'Minimum bathrooms cannot exceed maximum bathrooms.'],
  ['min_square_feet', 'max_square_feet', 'Minimum square footage cannot exceed maximum square footage.'],
  ['min_year_built', 'max_year_built', 'Minimum year built cannot exceed maximum year built.'],
  ['min_lot_size_sqft', 'max_lot_size_sqft', 'Minimum lot size cannot exceed maximum lot size.'],
];

const NUMERIC_DRAFT_FIELDS: Array<keyof BuyBoxFormDraft> = [
  'min_acquisition_price',
  'max_acquisition_price',
  'min_arv',
  'max_arv',
  'max_renovation_budget',
  'max_percent_of_arv',
  'min_projected_profit',
  'min_bedrooms',
  'max_bedrooms',
  'min_bathrooms',
  'max_bathrooms',
  'min_square_feet',
  'max_square_feet',
  'min_year_built',
  'max_year_built',
  'min_lot_size_sqft',
  'max_lot_size_sqft',
];

const NUMERIC_LABELS: Record<string, string> = {
  min_acquisition_price: 'Minimum acquisition price',
  max_acquisition_price: 'Maximum acquisition price',
  min_arv: 'Minimum ARV',
  max_arv: 'Maximum ARV',
  max_renovation_budget: 'Maximum renovation budget',
  max_percent_of_arv: 'Maximum % of ARV',
  min_projected_profit: 'Minimum projected profit',
  min_bedrooms: 'Minimum bedrooms',
  max_bedrooms: 'Maximum bedrooms',
  min_bathrooms: 'Minimum bathrooms',
  max_bathrooms: 'Maximum bathrooms',
  min_square_feet: 'Minimum square footage',
  max_square_feet: 'Maximum square footage',
  min_year_built: 'Minimum year built',
  max_year_built: 'Maximum year built',
  min_lot_size_sqft: 'Minimum lot size',
  max_lot_size_sqft: 'Maximum lot size',
};

function toText(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

export function emptyBuyBoxDraft(): BuyBoxFormDraft {
  return {
    name: '',
    is_active: true,
    investment_strategy: '',
    coverage_scope: 'local',
    preferred_markets: [{ city: '', state: '' }],
    preferred_zip_codes: '',
    excluded_zip_codes: '',
    counties: '',
    min_acquisition_price: '',
    max_acquisition_price: '',
    min_arv: '',
    max_arv: '',
    max_renovation_budget: '',
    max_percent_of_arv: '',
    min_projected_profit: '',
    min_bedrooms: '',
    max_bedrooms: '',
    min_bathrooms: '',
    max_bathrooms: '',
    min_square_feet: '',
    max_square_feet: '',
    min_year_built: '',
    max_year_built: '',
    min_lot_size_sqft: '',
    max_lot_size_sqft: '',
    property_types: [],
    renovation_severities: [],
    occupancy_preferences: [],
    funding_preferences: [],
    additional_notes: '',
    last_confirmed_date: '',
    // Mirrors backend DEFAULT_BUY_BOX_HARD_REQUIREMENTS (hooks/useBuyers.ts
    // DEFAULT_BUY_BOX_HARD_REQUIREMENTS) so new boxes start with core-fit
    // criteria as hard requirements rather than an explicit empty list.
    hard_requirements: [
      'geography',
      'investment_strategy',
      'acquisition_price',
      'property_types',
    ],
  };
}

export function buyBoxDraftFromBox(box: BuyerBuyBox): BuyBoxFormDraft {
  return {
    name: box.name,
    is_active: box.is_active,
    investment_strategy: box.investment_strategy ?? '',
    coverage_scope: box.coverage_scope ?? 'local',
    preferred_markets:
      box.preferred_markets.length > 0
        ? box.preferred_markets.map((m) => ({ city: m.city ?? '', state: m.state }))
        : [{ city: '', state: '' }],
    preferred_zip_codes: box.preferred_zip_codes.join(', '),
    excluded_zip_codes: box.excluded_zip_codes.join(', '),
    counties: box.counties.map((c) => `${c.county}, ${c.state}`).join('\n'),
    min_acquisition_price: toText(box.min_acquisition_price),
    max_acquisition_price: toText(box.max_acquisition_price),
    min_arv: toText(box.min_arv),
    max_arv: toText(box.max_arv),
    max_renovation_budget: toText(box.max_renovation_budget),
    max_percent_of_arv: toText(box.max_percent_of_arv),
    min_projected_profit: toText(box.min_projected_profit),
    min_bedrooms: toText(box.min_bedrooms),
    max_bedrooms: toText(box.max_bedrooms),
    min_bathrooms: toText(box.min_bathrooms),
    max_bathrooms: toText(box.max_bathrooms),
    min_square_feet: toText(box.min_square_feet),
    max_square_feet: toText(box.max_square_feet),
    min_year_built: toText(box.min_year_built),
    max_year_built: toText(box.max_year_built),
    min_lot_size_sqft: toText(box.min_lot_size_sqft),
    max_lot_size_sqft: toText(box.max_lot_size_sqft),
    property_types: [...box.property_types],
    renovation_severities: [...box.renovation_severities],
    occupancy_preferences: [...box.occupancy_preferences],
    funding_preferences: [...box.funding_preferences],
    additional_notes: box.additional_notes ?? '',
    last_confirmed_date: box.last_confirmed_date ?? '',
    hard_requirements: [...box.hard_requirements],
  };
}

export function parseDraftNumber(raw: string): { ok: boolean; value: number | null } {
  const text = raw.trim();
  if (!text) return { ok: true, value: null };
  const numeric = Number(text);
  if (!Number.isFinite(numeric)) return { ok: false, value: null };
  return { ok: true, value: numeric };
}

export function parseZipInput(raw: string): string[] {
  const tokens = raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const token of tokens) {
    if (!out.includes(token)) out.push(token);
  }
  return out;
}

export function parseCountyInput(raw: string): Array<{ county: string; state: string }> {
  const lines = raw
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.map((line) => {
    const comma = line.lastIndexOf(',');
    if (comma === -1) return { county: line, state: '' };
    return {
      county: line.slice(0, comma).trim(),
      state: line.slice(comma + 1).trim().toUpperCase(),
    };
  });
}

/** Return the first client-side validation error, or null when valid. */
export function validateBuyBoxDraft(draft: BuyBoxFormDraft): string | null {
  if (!draft.name.trim()) return 'Buy box name is required.';
  for (const field of NUMERIC_DRAFT_FIELDS) {
    const parsed = parseDraftNumber(String(draft[field]));
    if (!parsed.ok) return `${NUMERIC_LABELS[String(field)] ?? String(field)} must be a number.`;
    if (parsed.value !== null && parsed.value < 0) {
      return `${NUMERIC_LABELS[String(field)] ?? String(field)} cannot be negative.`;
    }
  }
  for (const [minField, maxField, message] of MIN_MAX_PAIRS) {
    const low = parseDraftNumber(String(draft[minField])).value;
    const high = parseDraftNumber(String(draft[maxField])).value;
    if (low !== null && high !== null && low > high) return message;
  }
  const pct = parseDraftNumber(draft.max_percent_of_arv).value;
  if (pct !== null && (pct <= 0 || pct > 100)) {
    return 'Maximum % of ARV must be greater than 0 and at most 100.';
  }
  const zipPattern = /^(\d{5})(-\d{4})?$/;
  for (const field of ['preferred_zip_codes', 'excluded_zip_codes'] as const) {
    for (const zip of parseZipInput(draft[field])) {
      if (!zipPattern.test(zip)) {
        return `${field === 'preferred_zip_codes' ? 'Preferred' : 'Excluded'} ZIP codes must be 5 digits.`;
      }
    }
  }
  const preferred = new Set(parseZipInput(draft.preferred_zip_codes).map((z) => z.slice(0, 5)));
  const excluded = parseZipInput(draft.excluded_zip_codes).map((z) => z.slice(0, 5));
  const overlap = excluded.filter((z) => preferred.has(z));
  if (overlap.length > 0) {
    return `ZIP codes cannot be both preferred and excluded: ${overlap.join(', ')}.`;
  }
  const validMarkets = draft.preferred_markets.filter((m) => m.state.trim().length === 2);
  if (draft.coverage_scope === 'statewide' && validMarkets.length === 0) {
    return 'Statewide coverage requires at least one preferred market (state).';
  }
  for (const market of draft.preferred_markets) {
    const state = market.state.trim();
    if (!market.city.trim() && !state) continue;
    if (!/^[A-Za-z]{2}$/.test(state)) {
      return 'Preferred markets need a 2-letter state abbreviation.';
    }
  }
  for (const county of parseCountyInput(draft.counties)) {
    if (!county.county || !/^[A-Za-z]{2}$/.test(county.state)) {
      return 'Counties must be entered as "County, ST".';
    }
  }
  return null;
}

/** Build the API payload from a draft (all fields included; empty = unspecified). */
export function buyBoxPayloadFromDraft(draft: BuyBoxFormDraft): BuyerBuyBoxPayload {
  const numberOrNull = (raw: string): number | null => {
    const parsed = parseDraftNumber(raw);
    return parsed.ok ? parsed.value : null;
  };
  const markets = draft.preferred_markets
    .map((m) => ({
      city: m.city.trim() || null,
      state: m.state.trim().toUpperCase(),
    }))
    .filter((m) => m.state.length === 2);
  return {
    name: draft.name.trim(),
    is_active: draft.is_active,
    investment_strategy: (draft.investment_strategy || null) as BuyerBuyBoxPayload['investment_strategy'],
    coverage_scope: draft.coverage_scope,
    preferred_markets: markets,
    preferred_zip_codes: parseZipInput(draft.preferred_zip_codes),
    excluded_zip_codes: parseZipInput(draft.excluded_zip_codes),
    counties: parseCountyInput(draft.counties),
    min_acquisition_price: numberOrNull(draft.min_acquisition_price),
    max_acquisition_price: numberOrNull(draft.max_acquisition_price),
    min_arv: numberOrNull(draft.min_arv),
    max_arv: numberOrNull(draft.max_arv),
    max_renovation_budget: numberOrNull(draft.max_renovation_budget),
    max_percent_of_arv: numberOrNull(draft.max_percent_of_arv),
    min_projected_profit: numberOrNull(draft.min_projected_profit),
    min_bedrooms: numberOrNull(draft.min_bedrooms),
    max_bedrooms: numberOrNull(draft.max_bedrooms),
    min_bathrooms: numberOrNull(draft.min_bathrooms),
    max_bathrooms: numberOrNull(draft.max_bathrooms),
    min_square_feet: numberOrNull(draft.min_square_feet),
    max_square_feet: numberOrNull(draft.max_square_feet),
    min_year_built: numberOrNull(draft.min_year_built),
    max_year_built: numberOrNull(draft.max_year_built),
    min_lot_size_sqft: numberOrNull(draft.min_lot_size_sqft),
    max_lot_size_sqft: numberOrNull(draft.max_lot_size_sqft),
    property_types: [...draft.property_types],
    renovation_severities: [...draft.renovation_severities],
    occupancy_preferences: [...draft.occupancy_preferences],
    funding_preferences: [...draft.funding_preferences],
    additional_notes: draft.additional_notes.trim() || null,
    last_confirmed_date: draft.last_confirmed_date.trim() || null,
    hard_requirements: [...draft.hard_requirements],
  };
}
